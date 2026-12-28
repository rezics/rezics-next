import { readingNote } from '@rezics/operations/resource';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { exactCollectionShare, exactCollectionShareFixture } from '../../../kernel/fake/collection-exact-share';
import recorded from '../../../kernel/recorded/thread.json';
import posts from '../../../kernel/recorded/thread-posts.json';
import { clubLabels } from '../../../library/collections/club-labels';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Lists/Collections/Reading club',
  id: 'pages-reading-club',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const { collection, original, duplicate, absentId } = exactCollectionShare;
const chapter = 'Chapter 2';
const prompt = 'Which drawing finally persuaded the prince?';
const { thread } = recorded;
const reply = posts.posts.find((post) => post.threadId === thread.id && post.id !== thread.firstPost.id)!;

function shared(post: string) {
  const club = exactCollectionShareFixture({
    readings: [
      readingNote({
        day: '2027-01-12',
        chapter,
        prompt,
        discussion: { thread: thread.id, post },
        challenge: { members: [original.id, duplicate.id], minimum: 2 },
      }),
      readingNote({ day: '2027-01-19', chapter, prompt: 'Read it again. What changed on the second reading?' }),
    ],
  });
  return () => (
    <PageStory
      visitor="Signed Out"
      previewNewTabs
      path={'/collections/' + collection.id + '/members/' + original.id}
      prepareFixture={club.prepare}
    />
  );
}

export const ReadTogether: Story = { render: shared(reply.id) };
export const MissingReply: Story = { render: shared(absentId) };

export const ReviewReread: Story = {
  ...ReadTogether,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByText(chapter);
    const disclosure = canvasElement.querySelector<HTMLElement>('[data-reading-challenge] summary')!;
    await userEvent.click(disclosure);
    await waitFor(() => {
      const challenge = within(canvasElement.querySelector<HTMLElement>('[data-reading-challenge]')!);
      const links = challenge.getAllByRole('link');
      expect(links[0]?.getAttribute('href')).toContain('/members/' + original.id);
      expect(links[1]?.getAttribute('href')).toContain('/members/' + duplicate.id);
    });
    await expect(canvas.queryByText(thread.title)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: clubLabels().reveal }));
    await expect(await canvas.findByText('The asteroid')).toBeVisible();
    await expect(canvas.queryByText(prompt)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_spoiler_hide() }));
    await expect(canvas.queryByText(thread.title)).toBeNull();
  },
};

export const NoOpeningFallback: Story = {
  ...MissingReply,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: clubLabels().reveal }));
    await expect(await canvas.findByText(m.thread_post_unavailable())).toBeVisible();
    await expect(canvas.queryByText(thread.title)).toBeNull();
  },
};
