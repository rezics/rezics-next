import { artwork } from '../../../../../../fixtures/storybook/artwork';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PostImageGallery } from '../../../threads/post-image-gallery';
import { gameGallery, gameId } from '../../../kernel/fixtures/game-showcase';
import { storyPostcardPhotos, storyPostPhotos } from '../../community/post-photo-fixtures';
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
      credentialMode="session"
      accountId={discussionReaderId}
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
  for (const credit of within(work)
    .getAllByRole('link')
    .filter((link) => link.closest('[data-feed-work-authors]'))) {
    await userEvent.tab();
    await expect(credit).toHaveFocus();
  }
  await userEvent.tab();
  await expect(menuFor(work)).toHaveFocus();
  const discussion = canvasElement.querySelector<HTMLElement>('[data-feed-card-kind="discussion"]')!.closest('li')!;
  const discussionLinks = within(discussion).getAllByRole('link');
  discussionLinks[0]!.focus();
  await userEvent.tab();
  await expect(discussionLinks[1]).toHaveFocus();
  await expect(discussionLinks[1]).toHaveAttribute('href', `/${getLocale()}/@mira`);
  await userEvent.tab();
  await expect(discussion.querySelector('time')!.closest('button')).toHaveFocus();
  await userEvent.tab();
  await expect(menuFor(discussion)).toHaveFocus();
  const reply = canvasElement.querySelector<HTMLElement>('[data-feed-card-kind="reply"]')!.closest('li')!;
  const byline = reply.querySelector('[data-feed-card-author] bdi')!.textContent;
  const replyTitle = within(reply).getByRole('heading').textContent;
  const postByline = `${m.home_card_kind_reply()} · ${byline} · `;
  const primaryReply = within(reply).getByRole('link', {
    name: (value) => value.startsWith(`${replyTitle} · ${postByline}`) && value.endsWith('UTC'),
  });
  await expect(primaryReply).toBeVisible();
  await expect(
    within(reply).getByRole('button', {
      name: (value) => value.startsWith(`${m.report_more()}: ${postByline}`) && value.endsWith(`UTC · ${replyTitle}`),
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
    const containerId = '0192f3a0-6c1e-7b2a-9d4e-000000000042';
    const postcards = storyPostcardPhotos(containerId);
    const landscapes = storyPostPhotos(containerId);
    const illustration = (
      id: string,
      alt: string,
      width: number,
      height: number,
      credit: typeof artwork.wave.credit | null = null,
    ) => ({
      alt,
      image: {
        id,
        containerId,
        digest: '0'.repeat(64),
        width,
        height,
        variants: [{ format: 'webp' as const, width, height }],
        placeholder: null,
        focalPoint: null,
        credit,
      },
    });
    const portraits = [
      illustration(gameId(70), 'Portrait of the lighthouse keeper', 320, 400),
      illustration(gameId(71), 'Portrait of the mapmaker', 320, 400),
    ];
    const stills = gameGallery.map(({ id, title }) => illustration(id, title, 960, 540));
    const prints = [artwork.wave, artwork.portrait, artwork.square].map(({ id, alt, width, height, credit }) =>
      illustration(id, alt, width, height, credit),
    );
    const sequence = [...postcards, ...stills, ...landscapes];
    return (
      <main className="mx-auto grid max-w-[39.25rem] gap-5 p-3 sm:p-4">
        <PostImageGallery images={postcards} locale={getLocale()} />
        <PostImageGallery images={prints} locale={getLocale()} />
        <PostImageGallery images={portraits} locale={getLocale()} />
        <PostImageGallery images={landscapes.slice(0, 1)} locale={getLocale()} />
        <PostImageGallery images={sequence} locale={getLocale()} />
      </main>
    );
  },
};
