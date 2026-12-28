import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ratingCounts } from '../../../features/pages/rating-counts';
import { bookEditions, bookRealm } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { recordedUnits } from '../../../threads/review-rating-display';
import { bookReady, visit as openView } from '../../support/book-showcase-story';
import { getLocale } from '../../../paraglide/runtime.js';
import { editionFigures, notes } from '../../support/edition-ratings';
import { EditionReviewStory, reviewTitle } from '../../support/edition-reviews';
import { editions } from '../../support/release-ratings';
import { chooseSelectOptionByName, chooseSelectValue } from '../../support/select-option';

const meta = {
  title: 'Book/Works/Edition Ratings',
  id: 'pages-library-edition-ratings',
  parameters: { layout: 'fullscreen' },
  render: () => <EditionReviewStory />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function compare(canvasElement: HTMLElement, prefix?: string, byAddress = false) {
  await bookReady({ canvasElement });
  await openView({ canvasElement }, 'editions');
  await within(canvasElement).findByRole('link', { name: bookEditions[3]!.labels.en! });
  // The first catalogue window can remount as the reader's preferences arrive.
  await waitFor(async () => {
    const current = canvasElement.querySelector<HTMLDetailsElement>('[data-slot="literary-edition-comparison"]')!;
    if (!current.open) await userEvent.click(current.querySelector('summary')!);
    const options = within(current);
    for (const edition of [bookEditions[2]!, bookEditions[3]!]) {
      const choice = options.getByRole('checkbox', { name: edition.labels.en! });
      if (choice.getAttribute('aria-checked') !== 'true') await userEvent.click(choice);
    }
    expect(options.getByRole('button', { name: m.literary_reader_editions() })).toBeEnabled();
    expect(current).toBeInTheDocument();
  });
  await userEvent.click(within(canvasElement).getByRole('button', { name: m.literary_reader_editions() }));
  const ratings = await waitFor(() => {
    const node = canvasElement.querySelector<HTMLElement>('[data-slot="edition-ratings"]');
    expect(node?.querySelector('summary')).toBeVisible();
    return node!;
  });
  await userEvent.click(ratings.querySelector('summary')!);
  const panel = within(ratings);
  const source = await panel.findByRole('combobox', { name: m.review_rating_source() });
  if (byAddress) {
    const lookup = await panel.findByRole('button', { name: m.rating_source_find_joined() });
    const pages = panel.getByRole('group', { name: m.review_rating_source() });
    const next = within(pages).getByRole('button', { name: m.threads_next_page() });
    const before = next.getBoundingClientRect().top - lookup.getBoundingClientRect().top;
    await userEvent.click(lookup);
    await expect(next).toBeVisible();
    await expect(next.getBoundingClientRect().top - lookup.getBoundingClientRect().top).toBeCloseTo(before, 0);
    await userEvent.type(panel.getByRole('textbox', { name: m.realm_picker_input() }), 'r/tide-archive{Enter}');
    await userEvent.click(await panel.findByRole('button', { name: m.home_realm_select() }));
    await expect(lookup).toHaveFocus();
    await expect(source).toHaveTextContent('r/tide-archive');
  } else {
    await chooseSelectValue(source, bookRealm);
  }
  const questionControls = within(await panel.findByRole('group', { name: m.home_question_label() }));
  await userEvent.click(await questionControls.findByRole('button', { name: m.threads_next_page() }));
  if (prefix) {
    await panel.findByRole('button', { name: m.public_account_previous_page() });
    await userEvent.type(panel.getByRole('textbox', { name: m.rating_personal_prefix() }), prefix + '{Enter}');
    await waitFor(() => expect(panel.queryByRole('button', { name: m.public_account_previous_page() })).toBeNull());
  }
  const question = await panel.findByRole('combobox', { name: m.home_question_label() });
  await chooseSelectOptionByName(question, /wording/);
  const column = (index: number) =>
    within(ratings.querySelector<HTMLElement>('[data-edition="' + editions.targets[index] + '"]')!);
  await waitFor(() => expect(column(0).getByText('0')).toBeVisible());
  ratings.scrollIntoView({ block: 'start' });
  return { panel, question, column };
}

export const KnownRatingSource: Story = {
  beforeEach: () => editionFigures(true).prepare(),
  play: async ({ canvasElement }) => {
    const { panel, column } = await compare(canvasElement, 'How acc', true);
    const memberships = within(panel.getByRole('group', { name: m.review_rating_source() }));
    await userEvent.click(memberships.getByRole('button', { name: m.threads_next_page() }));
    await memberships.findByRole('button', { name: m.public_account_previous_page() });
    await expect(panel.getByRole('combobox', { name: m.review_rating_source() })).toHaveTextContent('r/tide-archive');
    await expect(column(1).getByText(new Intl.NumberFormat(getLocale()).format(3.2))).toBeVisible();
  },
};

export const Translation: Story = {
  beforeEach: () => editionFigures().prepare(),
  play: async ({ canvasElement }) => {
    const { column } = await compare(canvasElement, 'How acc');
    await expect(await column(1).findByText(new Intl.NumberFormat(getLocale()).format(3.2))).toBeVisible();
    for (const [index, id] of editions.targets.entries()) {
      const link = column(index).getByRole('link');
      await expect(link).toHaveAttribute('target', '_blank');
      const url = new URL((link as HTMLAnchorElement).href);
      await expect(url.pathname).toContain('/subjects/' + id + '/');
      await expect(url.searchParams.get('reviewPlace')).toBe(editions.question.realmId);
      await expect(url.searchParams.get('ratingQuestionId')).toBe(editions.question.id);
    }
  },
};

async function checkReviewWindow(canvasElement: HTMLElement, hardcover: boolean) {
  const visit = new URLSearchParams(window.location.search).get('visit');
  const selected = visit && new URL(visit, window.location.origin).searchParams.get('ratingQuestionId');
  const question = selected === notes.id ? notes : editions.question;
  const canvas = within(canvasElement);
  await waitFor(() =>
    expect(canvasElement.querySelector('[data-review-criterion]')).toHaveTextContent(question.meaning),
  );
  if (!hardcover || question === notes) {
    await expect(await canvas.findByText(m.literary_edition_cited_reviews_empty())).toBeVisible();
    await expect(canvas.queryByText(reviewTitle)).toBeNull();
    return;
  }
  await expect(await canvas.findByRole('link', { name: reviewTitle })).toBeVisible();
  const score = canvasElement.querySelector('[data-slot="subject-review"] [data-slot="review-score"]');
  await expect(score).toHaveTextContent(recordedUnits(0, getLocale()));
  await expect(score).toHaveTextContent(m.review_rating_scale_unknown());
  await expect(score).not.toHaveTextContent('/');
}

export const CitedReviews: Story = {
  render: () => <EditionReviewStory edition={0} />,
  beforeEach: () => editionFigures().prepare(),
  play: ({ canvasElement }) => checkReviewWindow(canvasElement, true),
};

export const NoCitedReviews: Story = {
  render: () => <EditionReviewStory edition={1} />,
  beforeEach: () => editionFigures().prepare(),
  play: ({ canvasElement }) => checkReviewWindow(canvasElement, false),
};

let visit: ReturnType<typeof editionFigures>;

export const InterruptedAndWithdrawn: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => {
    visit = editionFigures();
    return visit.prepare(true);
  },
  play: async ({ canvasElement }) => {
    const { panel, question, column } = await compare(canvasElement);
    const retry = await column(1).findByRole('button', { name: m.subject_section_retry() });
    const before = visit.reads.length;
    await userEvent.click(retry);
    const mean = new Intl.NumberFormat(getLocale()).format(3.2);
    await expect(await column(1).findByText(mean)).toBeVisible();
    await expect(visit.reads.slice(before)).toEqual([editions.targets[1]]);
    await userEvent.click(column(1).getByText(mean));
    await expect(panel.getByRole('figure')).toBeVisible();
    visit.withdraw();
    const refresh = panel.getByRole('button', { name: m.home_question_refresh() });
    await userEvent.click(refresh);
    const counts = ratingCounts(getLocale());
    await waitFor(() => expect(column(1).getByText(counts.total(4))).toBeVisible());
    await expect(column(1).getByText(counts.remaining(1))).toBeVisible();
    await expect(column(1).queryByText(mean)).toBeNull();
    await expect(panel.queryByRole('figure')).toBeNull();
    await chooseSelectOptionByName(question, /place names/);
    await waitFor(() => expect(column(0).getByText(counts.total(0))).toBeVisible());
    await expect(column(0).queryByText('0')).toBeNull();
    await chooseSelectOptionByName(question, /wording/);
    await waitFor(() => expect(column(0).getByText('0')).toBeVisible());
    visit.retire();
    await userEvent.click(panel.getByRole('button', { name: m.home_question_refresh() }));
    await expect(await panel.findByText(m.rating_population_unavailable())).toBeVisible();
    await expect(panel.queryByText(editions.question.meaning)).toBeNull();
  },
};
