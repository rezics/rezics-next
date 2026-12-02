import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { chamberReviewExamples } from '../../../kernel/fake/book-review-fixtures';
import { classicBook } from '../../../kernel/fixtures/classic-books';
import { getLocale } from '../../../paraglide/runtime.js';
import { languageName } from '../../../subject/language';
import { m } from '../../../paraglide/messages.js';
import { ClassicBookStory, classicBookReady, frontPageClassic } from '../../support/classic-book-story';
import { atView } from '../../support/book-showcase-story';

const openingReview = 'A family seen from inside its household';
const openingTail = /The household looks different when the poems lead the way/;

const meta = {
  title: 'Book/Works/Dream of the Red Chamber',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A complete Book visit with multilingual reading, personal library controls, 120 chapters, sourced characters and a paged set of original community reviews.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--rich-member' },
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const community = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    const reviews = within(community);
    const articles = reviews.getAllByRole('article');
    await expect(articles).toHaveLength(10);
    await expect(community.querySelector('[data-slot="book-review-window"]')).toHaveTextContent(
      m.subject_book_review_window({ first: '1', last: '10', count: '10+' }),
    );
    await expect(community.querySelector('details[open]')).toBeNull();
    const first = within(articles[0]!);
    await expect(first.getByRole('link', { name: openingReview })).toBeVisible();
    await expect(first.getByText(m.subject_summary_expand(), { exact: true })).toBeVisible();
    const short = reviews.getByRole('link', { name: 'A slower second reading helped' }).closest('article')!;
    await expect(within(short).getByText(m.subject_summary_expand(), { exact: true })).not.toBeVisible();
    const more = reviews.getByRole('link', { name: m.subject_book_more_reviews() });
    await expect(articles[9]!.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

export const Contents: Story = {
  parameters: { __id: 'pages-library-books--contents' },
  render: () => <ClassicBookStory view="contents" />,
  play: async (context) => {
    await atView(context, 'contents');
    const outline = context.canvasElement.querySelector('[data-slot="literary-window"]');
    await expect(outline).toBeVisible();
    await expect(outline?.querySelectorAll('li[data-statement-id]')).toHaveLength(12);
  },
};

export const Characters: Story = {
  parameters: { __id: 'pages-library-books--characters' },
  render: () => <ClassicBookStory view="characters" />,
  play: (context) => atView(context, 'characters'),
};

export const Reviews: Story = {
  parameters: { __id: 'pages-library-books--reviews' },
  render: () => <ClassicBookStory view="reviews" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    const title = await canvas.findByRole('link', { name: 'A family seen from inside its household' });
    const row = title.closest('article')!;
    await expect(row.querySelectorAll('[data-slot="feed-action-bar"]')).toHaveLength(1);
    await expect(row.querySelector('[data-slot="review-score"]')).toBeVisible();
    await expect(row.querySelector('[data-slot="community-activity"]')).toBeVisible();
    await expect(within(row).getByText(m.subject_summary_expand())).toBeVisible();
    await expect(row).not.toHaveTextContent('License');
    const second = canvas.getByRole('link', { name: 'The conversations between the poems' }).closest('article')!;
    await expect(second).toHaveTextContent('Gwen Field');
    await expect(canvas.getByRole('link', { name: m.subject_community_more() })).toHaveAttribute(
      'href',
      expect.stringContaining('cursor='),
    );
  },
};

export const SignedOut: Story = {
  parameters: { __id: 'pages-library-books--rich-signed-out' },
  render: () => <ClassicBookStory member={false} />,
  play: classicBookReady(undefined, false),
};

export const ChangeBookLanguage: Story = {
  name: 'Interaction · change the work language',
  tags: ['interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const more = context.canvasElement.querySelector('[data-slot="subject-other-views"] > summary')!;
    await userEvent.click(more);
    const language = await canvas.findByText(m.subject_book_language(), { selector: 'summary' });
    await userEvent.click(language);
    await userEvent.click(canvas.getByRole('button', { name: languageName('zh-Hant', getLocale()) ?? 'zh-Hant' }));
    await expect(await canvas.findByRole('heading', { level: 1, name: '紅樓夢' })).toBeVisible();
    const about = context.canvasElement.querySelector('[data-slot="subject-summary"]')!;
    await expect(about).toHaveTextContent(classicBook(frontPageClassic).synopsis['zh-Hant']!);
    await expect(about).not.toHaveTextContent(/English \(en\)|\(zh-Hant\)/);
    await expect(more).toHaveFocus();
  },
};

export const CommunityReviewInteraction: Story = {
  name: 'Interaction · read and close one community review',
  tags: ['interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await Home.play!(context);
    const community = within(context.canvasElement).getByRole('region', { name: m.subject_book_community_reviews() });
    const [first, second] = within(community).getAllByRole('article');
    const row = within(first!);
    const body = first!.querySelector('[data-slot="native-text-disclosure"]')!;
    const detail = body.querySelector('details')!;
    const full = within(detail.querySelector<HTMLElement>('div')!);
    await expect(full.getByText(openingTail)).not.toBeVisible();
    const summary = detail.querySelector('summary')!;
    await userEvent.click(row.getByText(m.subject_summary_expand(), { exact: true }));
    await expect(detail).toHaveAttribute('open');
    await expect(summary).toHaveFocus();
    await expect(full.getByText(openingTail)).toBeVisible();
    await expect(second!.querySelector('details[open]')).toBeNull();
    await userEvent.click(row.getByText(m.subject_summary_collapse(), { exact: true }));
    await expect(detail).not.toHaveAttribute('open');
    await expect(full.getByText(openingTail)).not.toBeVisible();
  },
};

export const ExpandReview: Story = {
  name: 'Interaction · expand a review and open its detail',
  tags: ['interaction'],
  render: () => <ClassicBookStory view="reviews" />,
  play: async (context) => {
    await Reviews.play!(context);
    const canvas = within(context.canvasElement);
    const title = canvas.getByRole('link', { name: 'A family seen from inside its household' });
    const row = within(title.closest('article')!);
    const tail = /The household looks different when the poems lead the way/;
    await expect(row.getByText(tail)).not.toBeVisible();
    await userEvent.click(row.getByText(m.subject_summary_expand()));
    await expect(row.getByText(tail)).toBeVisible();
    await userEvent.click(row.getByText(m.subject_summary_collapse()));
    await expect(row.getByText(tail)).not.toBeVisible();
    await userEvent.click(title);
    await expect(
      await canvas.findByRole('heading', { level: 1, name: 'A family seen from inside its household' }),
    ).toBeVisible();
    window.history.back();
    await atView(context, 'reviews');
    const firstPage = context.canvasElement.querySelectorAll('[data-slot="review-list"] article').length;
    const laterTitle = chamberReviewExamples[firstPage - 1]!.title;
    await userEvent.click(canvas.getByRole('link', { name: m.subject_community_more() }));
    await expect(await canvas.findByRole('link', { name: laterTitle })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'A family seen from inside its household' })).toBeNull();
  },
};
