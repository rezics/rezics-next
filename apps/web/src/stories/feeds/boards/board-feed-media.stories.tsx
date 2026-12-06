import type { Meta, StoryObj } from '@storybook/react-vite';
import type { BoardPageResponse } from '@rezics/client';
import { fromMarkdown, withDocumentIds } from '@rezics/document';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { composedCommunityRegion } from '../../../features/pages/subject-community';
import { SubjectCommunityRegion } from '../../../features/pages/subject-community-view';
import { GLOBAL } from '../../../features/pages/subject-ratings-ids';
import {
  communityAuthor,
  communitySubject,
  communityThread,
  communityThreadPage,
} from '../../../kernel/fake/subject-community';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { BoardFeed } from '../../../threads/board-feed';
import { photos, storyPostPhotos } from '../../post-photo-fixtures';
import { PatternStory } from '../../page';

type Variant = 'single' | 'multiple' | 'spoiler' | 'text';
const now = '2026-11-23T10:00:00.000Z';
function mediaCard(variant: Variant): BoardPageResponse['threads'][number] {
  const source = communityThread('discussion');
  const supplied = storyPostPhotos(source.id);
  const images = (variant === 'single' ? supplied.slice(0, 1) : variant === 'text' ? [] : supplied).map(
    ({ image }) => image,
  );
  const body = fromMarkdown(
    variant === 'spoiler'
      ? 'A view from the rim. >!The last photo takes you inside the watchtower.!<'
      : 'Three stops along the South Rim, from the river to the watchtower.',
    'blocks',
  );
  const nodes = images.map(({ id }, i) => ({ type: 'image', attrs: { src: id, alt: photos[i]!.alt } }));
  const thread = {
    ...source,
    title: 'A morning at Desert View',
    firstPost: {
      ...source.firstPost,
      mediaIds: images.map(({ id }) => id).reverse(),
      body: { ...body, doc: withDocumentIds({ ...body.doc, content: [...body.doc.content!, ...nodes] }) },
    },
  };
  const author = {
    state: 'available' as const,
    id: source.authorId,
    displayName: communityAuthor.displayName,
    handle: communityAuthor.handle,
    kind: 'actor' as const,
    automated: false,
  };
  return {
    thread,
    target: { kind: 'thread', id: thread.id, boardId: thread.boardId },
    authors: { thread: author, openingPost: author },
    media: images.length ? { state: 'available', images: images.toReversed() } : { state: 'none', images: [] },
    interaction: {
      target: { kind: 'thread', id: thread.id },
      counts: { state: 'as-of', values: { upvote: 18, downvote: 2 }, source: { epoch: 1, position: '18' } },
      viewer: { state: 'not-applicable' },
    },
    comments: {
      state: 'current',
      cohort: 'public',
      count: { kind: 'exact', value: 4 },
      lastActivityAt: null,
      source: { epoch: 1, position: '18' },
    },
    actions: { reply: 'sign-in', react: 'sign-in', share: 'available' },
  };
}

function PhotoPost({ variant }: { variant: Variant }) {
  const locale = getLocale();
  const card = mediaCard(variant);
  const { thread } = card;
  return (
    <PatternStory visitor="Signed Out" path={`/${locale}/audiences/${thread.boardId}`}>
      <main className="mx-auto w-full max-w-[46rem] min-w-0 px-2 py-4 sm:px-6 sm:py-6">
        <BoardFeed
          boardId={thread.boardId}
          page={{ threads: [thread], pinnedThreads: [], next: null, rankRefreshedAt: null, pinRevision: '0' }}
          openingRows={{ threads: [card], pinnedThreads: [] }}
          sort="new"
          authors={null}
          now={now}
        />
      </main>
    </PatternStory>
  );
}

function SubjectPhotoPost() {
  const locale = getLocale();
  const subject = { ...communitySubject, label: 'Grand Canyon' };
  const { thread, media } = mediaCard('multiple');
  const source = communityThread('discussion');
  const row = {
    ...source,
    title: thread.title,
    firstPost: thread.firstPost,
    card: {
      ...source.card,
      media,
      currentness: { ...source.card.currentness, media: 'current' },
    },
  };
  const region = composedCommunityRegion(
    { status: 200, body: communityThreadPage('discussion', subject, [row], null) },
    { kind: 'subjectThreads', id: subject.id, place: GLOBAL, threadKind: 'discussion', limit: 20 },
  );
  const href = subjectViewHref(subject, locale, 'discussion');

  return (
    <PatternStory visitor="Signed Out" path={href}>
      <main className="mx-auto w-full max-w-[46rem] min-w-0 px-2 py-4 sm:px-6 sm:py-6">
        <SubjectCommunityRegion
          id="photo-discussions"
          kind="discussion"
          region={region}
          authors={{ [communityAuthor.id]: communityAuthor }}
          now={now}
          subject={subject}
          locale={locale}
          href={href}
        />
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Feeds/Boards/Photo Posts',
  id: 'board-feed-media',
  component: PhotoPost,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof PhotoPost>;
export default meta;
type Story = StoryObj<typeof meta>;

async function galleryPlay({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const settled = async (index: number) => {
    await expect(await canvas.findByRole('img', { name: photos[index]!.alt })).toBeVisible();
    await waitFor(() => {
      const track = canvasElement.querySelector('[data-slot="carousel-content"]')!;
      const selected = track.querySelectorAll('[data-slot="carousel-item"]')[index]!;
      expect(Math.abs(selected.getBoundingClientRect().x - track.getBoundingClientRect().x)).toBeLessThan(1);
    });
  };
  await settled(0);
  const next = await canvas.findByRole('button', { name: m.feed_photo_next() });
  await waitFor(() => expect(next).toBeEnabled());
  await userEvent.click(next);
  await settled(1);
  await userEvent.click(next);
  await settled(2);
  const prev = canvas.getByRole('button', { name: m.feed_photo_previous() });
  await userEvent.click(prev);
  await settled(1);
  prev.focus();
  await userEvent.keyboard('{ArrowLeft}');
  await settled(0);
}

export const SinglePhoto: Story = {
  args: { variant: 'single' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picture = await canvas.findByRole('img', { name: photos[0].alt });
    await expect(picture.closest('a')).toHaveAttribute('href', expect.stringContaining('/threads/'));
  },
};
export const MultiplePhotos: Story = { args: { variant: 'multiple' }, play: galleryPlay };
export const SubjectDiscussion: Story = {
  args: { variant: 'multiple' },
  render: () => <SubjectPhotoPost />,
  play: async ({ canvasElement }) => {
    await galleryPlay({ canvasElement });
    const canvas = within(canvasElement);
    const thread = canvas.getByRole('link', { name: 'A morning at Desert View' });
    const picture = canvas.getByRole('img', { name: photos[0].alt });
    await expect(picture.closest('a')).toHaveAttribute('href', thread.getAttribute('href'));
  },
};
export const SpoilerPhotos: Story = {
  args: { variant: 'spoiler' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('[data-slot="post-image-gallery"]')).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_reveal_spoiler() }));
    await expect(await canvas.findByRole('img', { name: photos[0].alt })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_spoiler_hide() }));
    await expect(canvasElement.querySelector('[data-slot="post-image-gallery"]')).toBeNull();
  },
};

export const TextOnly: Story = { args: { variant: 'text' } };
