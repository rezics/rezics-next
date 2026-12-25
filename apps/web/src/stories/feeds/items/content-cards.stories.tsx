import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PostImageGallery } from '../../../threads/post-image-gallery';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { conversationDiscussion, discussionReaderId } from '../../../kernel/fake/board-conversation';
import { prepareFavoriteChoices } from '../../../kernel/fake/favorite-defaults';
import { PageStory, pagePaths, pageReady } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

function Reading({ long = false }: { long?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture={long ? 'long-cards' : 'cards'}
      prepareFixture={prepareStoryServerRequests}
    />
  );
}

const meta = {
  title: 'Feeds/Items/Content Cards',
  id: 'patterns-feed-card-reading',
  component: Reading,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof Reading>;
export default meta;
type Story = StoryObj<typeof meta>;

const journey: Story['play'] = async ({ canvasElement }) => {
  await pageReady({ canvasElement });
  await within(canvasElement).findByRole('heading', { name: 'Mira Okabe' });
  const work = canvasElement.querySelector<HTMLElement>('[data-feed-card-kind="work"]')!.closest('li')!;
  const menuFor = (item: HTMLElement) =>
    within(item).getByRole('button', { name: `${m.report_more()}: ${within(item).getByRole('heading').textContent}` });
  const primary = within(work).getByRole('link', { name: within(work).getByRole('heading').textContent! });
  primary.focus();
  await userEvent.tab();
  await expect(menuFor(work)).toHaveFocus();
  const discussion = canvasElement.querySelector<HTMLElement>('[data-feed-card-kind="discussion"]')!.closest('li')!;
  const discussionLinks = within(discussion).getAllByRole('link');
  discussionLinks[0]!.focus();
  await userEvent.tab();
  await expect(discussionLinks[1]).toHaveFocus();
  await expect(discussionLinks[1]).toHaveAttribute('href', `/${getLocale()}/@mira`);
  await userEvent.tab();
  await expect(menuFor(discussion)).toHaveFocus();
  const reply = canvasElement.querySelector<HTMLElement>('[data-feed-card-kind="reply"]')!.closest('li')!;
  const byline = reply.querySelector('[data-feed-card-author] bdi')!.textContent;
  const date = reply.querySelector('time')!.textContent;
  const replyTitle = within(reply).getByRole('heading').textContent;
  const postByline = `${m.home_card_kind_reply()} · ${byline} · ${date}`;
  await expect(within(reply).getByRole('link', { name: `${replyTitle} · ${postByline}` })).toBeVisible();
  await expect(
    within(reply).getByRole('button', {
      name: `${m.report_more()}: ${postByline} · ${replyTitle}`,
    }),
  ).toBeVisible();
  await expect(canvasElement.querySelector('a a, a button, button a')).toBeNull();
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  const canvas = within(canvasElement);
  const review = 'A small book with lasting questions';
  await userEvent.click(canvas.getByRole('link', { name: review }));
  await expect(await canvas.findByRole('heading', { name: review, level: 1 })).toBeVisible();
};

function prepareDiscussionSaves() {
  const release = prepareStoryServerRequests();
  const reset = prepareFavoriteChoices(conversationDiscussion.id);
  return () => {
    reset();
    release();
  };
}

export const MixedCards: Story = {
  parameters: {
    admitted: [
      'selling',
      'purchases',
      'agent_verification',
      'library_entry.restore',
      'reading_progress',
      'content_favorite.list',
      'content_favorite.states',
      'content_favorite.save',
      'content_favorite.update',
      'content_favorite.remove',
      'collections',
      'personal_library',
    ],
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      accountId={discussionReaderId}
      credentialMode="session"
      homeFeedFixture="cards"
      prepareFixture={prepareDiscussionSaves}
    />
  ),
};

export const ReadingJourney: Story = { tags: ['interaction'], play: journey };

export const LongKeyboard: Story = { args: { long: true } };

export const PhotoLayouts: Story = {
  render: () => {
    const photos = [11, 12, 13, 10, 11].map((n, index) => {
      const width = n === 10 ? 320 : 960;
      const height = n === 10 ? 320 : 640;
      return {
        alt: `Field notes ${index + 1}`,
        image: {
          id: `0193e100-0000-7000-8000-0000000000${n}`,
          containerId: 'prepared',
          digest: '0'.repeat(64),
          width,
          height,
          variants: [{ format: 'webp' as const, width, height }],
          placeholder: null,
          focalPoint: null,
          credit: null,
        },
      };
    });
    return (
      <main className="mx-auto grid max-w-5xl gap-5 p-4 sm:grid-cols-2">
        {[1, 2, 3, 4, 5].map((count) => (
          <PostImageGallery
            key={count}
            images={photos.slice(0, count)}
            href={`/${getLocale()}/threads/prepared/field-notes`}
            locale={getLocale()}
          />
        ))}
      </main>
    );
  },
};
