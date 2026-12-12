import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { communityRegionAnchor, subjectPublicationHref } from '../../../features/pages/subject-community-navigation';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { classicBook, classicSummary } from '../../../kernel/fixtures/classic-books';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { ClassicBookStory, classicBookReady, frontPageClassic } from '../../support/classic-book-story';

const meta = {
  title: 'Book/Works/Review Composer',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const work = classicBook(frontPageClassic);

function reviewVisit() {
  const locale = getLocale();
  const subject = { id: work.id, label: classicSummary(work.id, locale).label.value };
  const returnTo = `${subjectViewHref(subject, locale, 'overview')}#${communityRegionAnchor('reviews')}`;
  const path = subjectPublicationHref({
    locale,
    subjectId: work.id,
    placeId: PAGE_GLOBAL_CONTEXT,
    kind: 'review',
    returnTo,
  });
  return { path, returnTo };
}

async function composerReady({ canvasElement }: { canvasElement: HTMLElement }) {
  const view = within(canvasElement);
  const heading = await view.findByRole('heading', { level: 1, name: m.thread_review_write() });
  await expect(heading).toBeVisible();
  const article = heading.closest('article')!;
  const writer = within(article);
  await expect(await writer.findByRole('textbox', { name: m.thread_title_label() })).toBeEnabled();
  await expect(await writer.findByRole('textbox', { name: m.thread_review_body() })).toBeVisible();
  await expect(await writer.findByRole('button', { name: m.thread_review_publish() })).toBeDisabled();
  await expect(article).toHaveTextContent(classicSummary(work.id).label.value);
  const back = article.querySelector<HTMLAnchorElement>('[data-slot="thread-create-return"]')!;
  await expect(back).toHaveAttribute('href', reviewVisit().returnTo);
  return back;
}

export const WriteAReview: Story = {
  name: 'Write a Review',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      prepareFixture={prepareClassicBookFixture}
      ratingsFixture="subject-ratings-global"
      path={reviewVisit().path}
    />
  ),
  play: async (context) => {
    await composerReady(context);
  },
};

export const ReturnToBookReviews: Story = {
  name: 'Interaction · open the editor and return to the book’s reviews',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const write = await canvas.findByRole('link', { name: m.subject_book_review_write() });
    const reviews = context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    const returnAnchor = reviews.id;
    await userEvent.click(write);
    const back = await composerReady(context);
    await expect(reviews).not.toBeInTheDocument();
    await expect(back.hash).toBe(`#${returnAnchor}`);
    await userEvent.click(back);
    await classicBookReady()(context);
    const restored = context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    await expect(restored).toHaveAttribute('id', returnAnchor);
    await expect(within(restored).getByRole('heading', { name: m.subject_book_community_reviews() })).toHaveFocus();
    await expect(back).not.toBeInTheDocument();
  },
};
