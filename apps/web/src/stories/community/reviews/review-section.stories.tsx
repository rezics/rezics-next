import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ReviewSection } from '../../../features/pages/review-section';
import { reviewConcepts } from '../../../kernel/fake/book-review-fixtures';
import { bookReviewTitles } from '../../../kernel/fake/book-showcase';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { game, gameSummary } from '../../../kernel/fixtures/game-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { atView, BookStory, historyTo } from '../../support/book-showcase-story';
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
    // The lazy introduction replaces a shorter synopsis above the ratings. Its image reserves its own space.
    await waitFor(() => {
      if (!canvasElement.querySelector('[data-slot="about-post"]'))
        throw new Error('Waiting for the game introduction');
      if (!canvasElement.querySelector('a[data-star-band]')) throw new Error('Waiting for the published distribution');
    });
    await canvasElement.ownerDocument.fonts.ready;
    const section = within(canvasElement).getByRole('region', { name: m.work_ratings_title() });
    section.scrollIntoView({ block: 'start', behavior: 'instant' });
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
  play: async (context) => {
    await atView(context, 'reviews');
    if (views[context.args.evidence] === 'rich') {
      await context.canvas.findByRole('heading', { name: m.subject_review_editorial() }, { timeout: 10_000 });
    }
  },
};

export const PersonalReviewReturn: StoryObj = {
  name: 'Interaction · open the only review and return to Your reviews',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory view="reviews" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    const action = { name: m.thread_review_mine() };
    (await canvas.findByRole('button', action)).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: bookReviewTitles[1]! }, { timeout: 10_000 });
    await historyTo(context, 'back', 'reviews');
    await waitFor(() => expect(canvas.getByRole('button', action)).toHaveFocus());
  },
};

export const Reviewer: StoryObj = {
  name: 'Reviewer · read a profile and follow',
  parameters: { controls: { disable: true } },
  render: () => <BookStory view="reviews" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { name: m.subject_review_editorial() }, { timeout: 10000 });
    await canvasElement.ownerDocument.fonts.ready;
    await waitFor(() => {
      const author = canvasElement.querySelector<HTMLElement>('[data-slot="subject-review-profile-stats"]');
      if (!author) throw new Error('Waiting for the first reviewer');
      const row = author.closest<HTMLElement>('[data-slot="subject-review"]')!;
      const viewport = canvasElement.ownerDocument.defaultView!;
      viewport.scrollBy({ top: row.getBoundingClientRect().top - 100, behavior: 'instant' });
    });
  },
};

const prepareFailedWindow = () => prepareGameShowcase('theme-failure');
const setting = reviewConcepts.find(({ name }) => name === 'Setting')!;

export const Recovery: StoryObj = {
  name: 'Recover a filtered game page',
  parameters: {
    controls: { disable: true },
    docs: { description: { story: 'The selected theme stays unavailable on retry. Clear it to read all reviews.' } },
  },
  render: () => {
    const locale = getLocale();
    const work = { id: game.id, label: gameSummary(game.id, locale).label.value };
    return (
      <PageStory
        visitor="Signed Out"
        credentialMode="anonymous"
        path={subjectViewHref(work, locale, 'reviews', '?reviewTagId=' + setting.id)}
        prepareFixture={prepareFailedWindow}
        ratingsFixture="subject-ratings-global"
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retry = await canvas.findByRole('link', { name: m.subject_section_retry() });
    const clear = canvas.getByRole('link', { name: m.review_theme_clear() });
    const destination = (link: HTMLElement) => new URL(link.getAttribute('href')!, window.location.origin);
    expect(destination(retry).searchParams.get('reviewTagId')).toBe(setting.id);
    expect(destination(clear).pathname).toBe(destination(retry).pathname);
    expect(destination(clear).searchParams.has('reviewTagId')).toBe(false);
    expect(canvas.queryByRole('link', { name: m.subject_community_review() })).toBeNull();
  },
};
