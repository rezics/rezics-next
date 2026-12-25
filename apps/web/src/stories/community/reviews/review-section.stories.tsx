import type { Meta, StoryObj } from '@storybook/react-vite';
import { waitFor, within } from 'storybook/test';
import { ReviewSection } from '../../../features/pages/review-section';
import { m } from '../../../paraglide/messages.js';
import { BookStory } from '../../support/book-showcase-story';
import { GameOverviewStory } from '../../support/game-overview-story';

const meta = {
  title: 'Community/Reviews/Review Section',
  component: ReviewSection,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Use ReviewList in a Subject document. ReviewSection binds its native window to Overview or the full Reviews page. Try a score range, change order, open a review and go Back. Writing opens NewThreadComposition with this work and return address.',
      },
    },
  },
} satisfies Meta<typeof ReviewSection>;
export default meta;

// Exercise the actual route and account observation. The story never manufactures permission props.
export const Overview: StoryObj = {
  name: 'Overview · browse a game as a guest',
  parameters: { controls: { disable: true } },
  render: () => <GameOverviewStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const action = await canvas.findByRole('link', { name: m.subject_community_review(), exact: true });
    await waitFor(() => {
      if (!canvasElement.querySelector('a[data-star-band]')) throw new Error('Waiting for the published distribution');
    });
    action.closest('section')!.scrollIntoView({ block: 'start', behavior: 'instant' });
  },
};

const views = {
  'Themes and summary': 'rich',
  'Summary alone': 'summary-only',
  'Themes after withdrawal': 'summary-withdrawn',
  'No reviews yet': 'sparse',
  'Accounts I follow': 'following-reviews',
} as const;

export const Page: StoryObj<{ evidence: keyof typeof views }> = {
  name: 'Full page · compare a book’s reviews',
  args: { evidence: 'Themes and summary' },
  argTypes: { evidence: { options: Object.keys(views), control: 'select' } },
  parameters: { controls: { include: ['evidence'] } },
  render: ({ evidence }) => <BookStory key={evidence} view="reviews" state={views[evidence]} />,
};
