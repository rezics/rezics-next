import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { littlePrinceRealm } from '../../../kernel/fake/little-prince-readers';
import { PageStory, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Feeds/Home/Work Library Actions',
  id: 'pages-discovery-home-work-library-prepared',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareReadingVisit() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseBooks = prepareBookShowcase('sparse');
  return () => {
    releaseBooks();
    releaseRequests();
  };
}

export const ProjectionStates: Story = {
  name: 'Saved, absent and repeated works',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading-repeated"
      prepareFixture={prepareReadingVisit}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const number = new Intl.NumberFormat(getLocale());
    const follow = { name: `${m.library_follow()} · ${m.library_visibility_private()} — ${littlePrinceRealm.title}` };
    const manage = { name: `${m.library_following()} — ${littlePrinceRealm.title}` };
    const upvote = (count: number) => ({ name: `${m.reaction_upvote()} ${number.format(count)}` });
    const rating = m.subject_ratings_yours({ score: `${number.format(8)} / ${number.format(10)}` });
    const continued = () => within(canvas.getByText(rating).closest('li')!);
    await expect(await canvas.findByText(rating)).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', follow));
    await expect(await canvas.findByRole('button', manage)).toBeEnabled();
    await userEvent.click(await continued().findByRole('button', upvote(42)));
    await waitFor(() => expect(continued().getByRole('button', upvote(43))).toHaveAttribute('aria-pressed', 'true'));
    const following = canvas.getByRole('button', { name: m.home_feed_following() });
    const toolbar = within(following.closest('nav')!);
    await userEvent.click(following);
    await canvas.findByRole('link', { name: 'Books I come back to' });
    await userEvent.click(toolbar.getByRole('button', { name: m.feeds_tabs_for_you() }));
    await expect(await canvas.findByText(rating)).toBeVisible();
    await expect(await continued().findByRole('button', upvote(43))).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(await canvas.findByRole('button', manage));
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole('button', {
        name: m.library_follow_unfollow(),
      }),
    );
    await expect(await canvas.findByRole('button', follow)).toBeEnabled();
  },
};

export const Unavailable: Story = {
  name: 'Reading progress without personal ratings or saved state',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading-unavailable"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};
