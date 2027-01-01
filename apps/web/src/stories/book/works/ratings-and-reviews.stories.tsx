import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { env } from '../../../../.storybook/cloudflare-workers';
import { bookRatingText } from '../../../features/pages/book-rating-stars';
import { atlasShowcaseReviewer } from '../../../kernel/fake/book-review-fixtures';
import {
  bookReviewTitles,
  changeBookRatingElsewhere,
  changePersonalScoreElsewhere,
  mergeBookWhileRating,
  narrationQuestion,
  replaceNarrationScale,
} from '../../../kernel/fake/book-showcase';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { QUESTION, reviewQuestions } from '../../../kernel/fake/ratings';
import { atlasEditorial, bookId } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { visitedPageName } from '../../support/visited-page-name';
import { getLocale } from '../../../paraglide/runtime.js';
import { recordedUnits } from '../../../threads/review-rating-display';
import { firstClub, firstIntroduction, lastClub, lastQuestion } from '../../support/book-rating-directory';
import { bookShelfState } from '../../support/book-shelf';
import { BookStory, atView, bookReady, historyTo, openReadingStatus, visit } from '../../support/book-showcase-story';
import { ClassicBookStory, classicBookReady } from '../../support/classic-book-story';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';

const meta = {
  title: 'Book/Works/Ratings and Reviews',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function coverActions({ canvasElement }: { canvasElement: HTMLElement }) {
  return within(canvasElement.querySelector<HTMLElement>('[data-slot="subject-primary-actions"]')!);
}

async function openRating({ canvasElement }: { canvasElement: HTMLElement }) {
  const trigger = await waitFor(() => {
    const button = canvasElement.querySelector<HTMLElement>(
      '[data-slot="subject-primary-actions"] [data-slot="personal-rating-trigger"]',
    );
    if (!button) throw new Error('Waiting for the personal rating');
    return button;
  });
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  const panel = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
    name: m.subject_rating_control_label(),
  });
  return { trigger, editor: within(panel) };
}

export const EditorialSummary: Story = {
  name: 'Summary and themes on full Reviews',
  render: () => <BookStory view="reviews" />,
};

export const ClassicReviewChoices: Story = {
  name: 'Interaction · choose a question without any matching classic reviews and return',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory view="reviews" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    const title = 'A family seen from inside its household';
    await canvas.findByRole('link', { name: title }, { timeout: 10_000 });
    const controls = () =>
      within(context.canvasElement.querySelector<HTMLElement>('[data-slot="book-review-controls"]')!);
    const filters = await reviewFilters(context.canvasElement);
    const pacing = reviewQuestions[1];
    const link = await filters.findByRole('link', { name: pacing.label });
    await expect(link).toHaveAttribute('href', expect.stringContaining(`ratingQuestionId=${pacing.id}`));
    await expect(
      filters.getByRole('link', { name: (label) => label.includes(m.review_rating_overall()) }),
    ).toBeVisible();
    link.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.search_no_results())).toBeVisible();
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-review-criterion]')).toHaveTextContent(pacing.label),
    );
    await userEvent.click(
      controls().getByRole('link', { name: (label) => label.startsWith(m.subject_book_review_any_criterion()) }),
    );
    await expect(await canvas.findByRole('link', { name: title })).toBeVisible();
    await waitFor(() => expect(context.canvasElement.querySelector('[data-review-criteria]')).toHaveFocus());
  },
};

async function reviewFilters(canvasElement: HTMLElement) {
  const region = canvasElement.querySelector<HTMLElement>('[data-slot="book-review-controls"]')!;
  const trigger = await within(region).findByRole('button', { name: m.search_filters() });
  await canvasElement.ownerDocument.fonts.ready;
  trigger.scrollIntoView({ block: 'center', behavior: 'instant' });
  const before = region.getBoundingClientRect().height;
  await userEvent.click(trigger);
  const panel = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.search_filters() });
  await expect(region.getBoundingClientRect().height).toBe(before);
  return within(panel);
}

async function openReviewQuestions(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { name: m.subject_review_editorial() }, { timeout: 10_000 });
  const controls = await reviewFilters(canvasElement);
  const criterion = await controls.findByRole('link', { name: (label) => label.includes(reviewQuestions[4].meaning) });
  return { controls, criterion };
}

export const ReviewQuestions: Story = {
  name: 'Choose between two rating questions with the same title',
  render: () => <BookStory view="reviews" />,
  play: async ({ canvasElement }) => {
    await openReviewQuestions(canvasElement);
  },
};

export const CitedWritingStyle: Story = {
  name: 'Writing style · same question title as the overall rating',
  render: () => <BookStory view="reviews" ratingQuestionId={reviewQuestions[4].id} />,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('link', { name: bookReviewTitles[9]! }, { timeout: 10_000 });
    // The distribution above the filters can arrive after the matching review.
    const criterion = await waitFor(() => {
      expect(canvasElement.querySelector('a[data-star-band]')).toBeVisible();
      const selected = canvasElement.querySelector<HTMLElement>('[data-review-criterion]');
      expect(selected).toHaveTextContent(reviewQuestions[4].meaning);
      return selected!;
    });
    await canvasElement.ownerDocument.fonts.ready;
    criterion.scrollIntoView({ block: 'start', behavior: 'instant' });
  },
};

export const ReviewOverview: Story = {
  name: 'Summary and themes on Overview',
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { name: m.subject_review_editorial() }, { timeout: 10_000 });
    const themes = await canvas.findByRole('group', { name: m.review_themes() });
    themes.closest('section')!.scrollIntoView({ block: 'start', behavior: 'instant' });
  },
};

export const SummaryOnly: Story = {
  name: 'Summary without assigned themes',
  render: () => <BookStory view="reviews" state="summary-only" />,
};

export const EmptyReviews: Story = {
  name: 'No ratings or reviews yet',
  render: () => <BookStory view="reviews" state="sparse" />,
};

export const ManageSummary: Story = {
  name: 'Choose a living review summary',
  render: () => <BookStory view="reviews" state="summary-editor" />,
};

export const InterruptedSummary: Story = {
  name: 'Current selection after an interrupted change',
  render: () => <BookStory view="reviews" state="summary-interrupted" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_summary_manage() }));
    const clear = () => canvas.findByRole('button', { name: m.subject_summary_clear() });
    await userEvent.click(await clear());
    await userEvent.click(await clear());
    const retry = await canvas.findByRole('button', { name: m.subject_summary_retry() });
    await expect(await canvas.findByText(m.subject_summary_uncertain())).toBeVisible();
    await userEvent.click(retry);
    await expect(await canvas.findByRole('button', { name: m.subject_summary_choose() })).toBeEnabled();
    const report = await canvas.findByText(m.subject_summary_uncertain());
    await waitFor(() => expect(report).toHaveFocus());
    await expect(canvas.queryByRole('button', { name: m.subject_summary_retry() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.subject_summary_reload() })).toBeNull();
  },
};

export const FollowedReviews: Story = {
  name: 'Editorial picks and accounts I follow',
  render: () => <BookStory state="following-reviews" view="reviews" />,
};

export const FollowingOverview: Story = {
  name: 'Compare reviews from the work',
  render: () => <BookStory state="following-reviews" />,
};

export const FollowingReturn: Story = {
  name: 'Interaction · find a followed reviewer beyond the public window',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory state="following-reviews" view="reviews" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    const toggle = () => canvas.findByRole('button', { name: m.review_following() });
    const title = 'I missed the harbour bell';
    const row = () => canvas.findByRole('link', { name: title }, { timeout: 5000 });
    await expect(await canvas.findByRole('heading', { name: bookReviewTitles[0]! })).toBeVisible();
    await expect(await canvas.findByRole('heading', { name: m.subject_review_editorial() })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
    await expect(canvas.queryByRole('link', { name: title })).toBeNull();
    (await toggle()).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await row()).toBeVisible();
    await expect(await row()).not.toHaveAttribute('href', expect.stringContaining('book-window-'));
    await expect(
      context.canvasElement.querySelector('[data-slot="review-themes"], [data-slot="book-review-window"]'),
    ).toBeNull();
    await userEvent.click(await row());
    await expect(await canvas.findByRole('heading', { level: 1, name: title })).toBeVisible();
    await historyTo(context, 'back', 'reviews');
    await waitFor(async () => expect(await row()).toHaveFocus());
    await userEvent.click(await toggle());
    await expect(await canvas.findByRole('heading', { name: bookReviewTitles[0]! })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: title })).toBeNull();
    await canvas.findByRole('heading', { name: m.subject_review_editorial() });
    await waitFor(async () => {
      const button = await toggle();
      await expect(button).toHaveFocus();
      const navigation = context.canvasElement.ownerDocument.querySelector('[data-phone-navigation]');
      const bounds = navigation?.getBoundingClientRect();
      const bottom = bounds?.height ? bounds.top : window.innerHeight;
      expect(button.getBoundingClientRect().bottom).toBeLessThanOrEqual(bottom);
    });
    await userEvent.click(await canvas.findByRole('link', { name: visitedPageName(2) }));
    await expect(await canvas.findByRole('link', { name: 'Every borrowed day has a cost' })).toBeVisible();
    await userEvent.click(await canvas.findByRole('link', { name: visitedPageName('previous') }));
    await expect(await canvas.findByRole('heading', { name: bookReviewTitles[0]! })).toBeVisible();
  },
};

export const GuestReviews: Story = {
  name: 'Public reviews without the private filter',
  render: () => <BookStory state="following-reviews" member={false} view="reviews" />,
};

export const WithdrawnSummary: Story = {
  name: 'Themes after the summary is withdrawn',
  render: () => <BookStory view="reviews" state="summary-withdrawn" />,
};

export const ReviewInvitation: Story = {
  name: 'Write a review',
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const section = await canvas.findByRole('region', { name: m.subject_book_ratings_authoring() });
    await expect(await within(section).findByRole('link', { name: m.subject_book_review_write() })).toBeVisible();
    await expect(section.querySelectorAll('a, button')).toHaveLength(1);
    section.scrollIntoView({ block: 'start', behavior: 'instant' });
  },
};

export const MemberReadback: Story = {
  name: 'Edit a saved rating',
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const saved = bookRatingText(8.5, getLocale());
    await coverActions(context).findByText(saved);
    const { editor } = await openRating(context);
    await expect(editor.getByRole('slider')).toHaveAttribute('aria-valuenow', '17');
    await waitFor(() =>
      expect(editor.getByRole('combobox', { name: m.rating_visibility() })).toHaveTextContent(
        m.library_visibility_private(),
      ),
    );
  },
};

export const QuestionCreatedAfterMerge: Story = {
  name: 'Question saved after the book merges',
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { editor } = await openRating(context);
    const click = async (name: string) => userEvent.click(await editor.findByRole('button', { name }));
    await click(m.rating_personal_title());
    await click(m.rating_personal_add());
    const meaning = 'Does the story keep its pace?';
    await userEvent.type(editor.getByRole('textbox', { name: m.rating_personal_label() }), 'Pacing');
    await userEvent.type(editor.getByRole('textbox', { name: m.rating_personal_meaning() }), meaning);
    const count = mergeBookWhileRating();
    const before = count();
    await click(m.rating_personal_add());
    const saved = await editor.findByRole('heading', { name: m.rating_personal_saved_no_access() });
    await expect(saved).toHaveFocus();
    await expect(count()).toBe(before + 1);
    await expect(editor.queryByText(meaning)).toBeNull();
    await expect(editor.queryByRole('button', { name: m.rating_personal_add() })).toBeNull();
    await expect(await editor.findByRole('link', { name: m.rating_personal_title() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/library\/ratings\/questions$/),
    );
  },
};

export const PrivateScoreConflict: Story = {
  name: 'Compare a newer private score with an unsaved choice',
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { editor } = await openRating(context);
    await userEvent.click(await editor.findByRole('button', { name: m.rating_personal_title() }));
    await userEvent.click(await editor.findByRole('button', { name: /Characterization.*Do their choices/ }));
    await userEvent.click(await editor.findByRole('radio', { name: '6' }));
    const other = changePersonalScoreElsewhere(0);
    await userEvent.click(editor.getByRole('button', { name: m.library_my_ratings_save() }));
    await expect(
      await editor.findByText(m.subject_rating_control_current_save({ score: '0', max: '10' })),
    ).toBeVisible();
    await expect(other.writes()).toBe(0);
    await expect(other.current()).toMatchObject({ units: 0, revision: 2 });
    await expect(editor.getByRole('button', { name: /6 \/ 10/ })).toBeEnabled();
  },
};

export const PersonalCriterion: Story = {
  name: 'Interaction · score characterization separately from the overall rating',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { editor, trigger } = await openRating(context);
    const click = async (name: string | RegExp) => {
      const button = await editor.findByRole('button', { name });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
    };
    const overall = await editor.findByRole('slider');
    overall.focus();
    await userEvent.keyboard('{End}');
    await click(m.rating_personal_title());
    await click(m.rating_personal_add());
    await userEvent.type(editor.getByRole('textbox', { name: m.rating_personal_label() }), 'Characterization');
    const meaning = 'Can I understand the reasons for each decision?';
    await userEvent.type(editor.getByRole('textbox', { name: m.rating_personal_meaning() }), meaning);
    await click(m.rating_personal_add());
    await expect(await editor.findByText(meaning)).toBeVisible();
    await expect(editor.queryByRole('combobox')).toBeNull();
    const choose = async (value: number) => {
      const radio = await editor.findByRole('radio', { name: new Intl.NumberFormat(getLocale()).format(value) });
      await userEvent.click(radio);
      await click(m.library_my_ratings_save());
      await expect(await editor.findByText(m.library_my_ratings_saved())).toBeVisible();
    };
    await choose(0);
    await click(m.rating_personal_title());
    await click(/Characterization.*Can I understand/);
    await expect(editor.getByRole('radio', { checked: true })).toHaveAttribute('value', '0');
    await choose(6);
    await click(m.realm_question_retire());
    await expect(editor.getByText(m.rating_personal_retire_detail())).toBeVisible();
    await click(m.action_cancel());
    await expect(editor.getByRole('radio', { checked: true })).toHaveAttribute('value', '6');
    const retire = async () => {
      await click(m.realm_question_retire());
      await click(m.realm_question_retire());
      await expect(await editor.findByText(m.rating_personal_retired_detail())).toBeVisible();
      await expect(editor.queryByRole('radio')).toBeNull();
    };
    await retire();
    await click(m.rw_personal_undo());
    await expect(await editor.findByText(m.rating_personal_restored())).toBeVisible();
    await retire();
    await click(m.rating_personal_title());
    await expect(await editor.findByRole('button', { name: /Characterization.*Do their choices/ })).toBeVisible();
    await expect(editor.queryByRole('button', { name: /Characterization.*Can I understand/ })).toBeNull();
    await click(m.rating_personal_retired());
    await click(/Characterization.*Can I understand/);
    await expect(editor.getByText(/6 \/ 10/)).toBeVisible();
    await click(m.realm_question_restore());
    await expect(await editor.findByText(m.rating_personal_restored())).toBeVisible();
    await expect(editor.getByRole('radio', { checked: true })).toHaveAttribute('value', '6');
    await click(m.library_my_ratings_clear());
    await click(m.action_cancel());
    await expect(editor.getByRole('radio', { checked: true })).toHaveAttribute('value', '6');
    await click(m.library_my_ratings_clear());
    await click(m.library_my_ratings_confirm_clear());
    await expect(await editor.findByText(m.library_my_ratings_cleared())).toBeVisible();
    await expect(editor.queryByRole('radio', { checked: true })).toBeNull();
    await click(m.rating_personal_title());
    await click(/Characterization.*Do their choices/);
    await expect(editor.getByRole('radio', { checked: true })).toHaveAttribute('value', '8');
    await click(m.rating_personal_title());
    await click(m.rating_personal_back());
    await expect(editor.getByRole('slider')).toHaveAttribute('aria-valuenow', '20');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(trigger).toHaveTextContent(bookRatingText(8.5, getLocale()));
  },
};

export const ReadingStatusFile: Story = {
  name: 'Review one book’s reading status before export',
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    await openReadingStatus(context);
    const canvas = within(context.canvasElement);
    const summary = await canvas.findByText(m.library_reading_status_file());
    await userEvent.click(summary);
    await userEvent.click(await canvas.findByText(m.library_reading_status_contents()));
    summary.scrollIntoView({ block: 'start', behavior: 'instant' });
  },
};

export const ReviewSearch: Story = {
  name: 'Search within published reviews',
  render: () => <BookStory view="reviews" reviewQuery="reading aloud" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: bookReviewTitles[10]! })).toBeVisible();
    await expect(canvas.getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue('reading aloud');
    const link = await canvas.findByRole('link', { name: m.subject_book_review_write() });
    const composer = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
    const origin = new URL(composer.searchParams.get('returnTo')!, composer);
    await expect(origin.searchParams.get('q')).toBe('reading aloud');
    await expect(origin.hash).toBe(`#${link.closest('[data-slot=review-list]')!.id}`);
    await expect(context.canvasElement.querySelector('#review-realm-heading')).toBeNull();
  },
};

export const NoReviewMatches: Story = {
  name: 'No matching reviews',
  render: () => <BookStory view="reviews" reviewQuery="coastal train timetable" />,
};

export const PermissionLimited: Story = {
  name: 'Member with limited contribution permission',
  render: () => <BookStory state="limited" />,
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const reviews = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    await expect(await within(reviews).findByText(m.subject_community_entry_denied())).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-slot=book-write-review]')).toBeNull();
  },
};

export const RateBook: Story = {
  name: 'Interaction · save, edit and clear a personal rating',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const expectRating = (name: string) =>
      waitFor(() => expect(coverActions(context).getByRole('button', { name })).toBeVisible());
    const { trigger, editor } = await openRating(context);
    const slider = await editor.findByRole('slider');
    slider.focus();
    await userEvent.keyboard('{End}{ArrowLeft>4/}');
    await expect(editor.getByRole('combobox', { name: m.rating_visibility() })).toHaveTextContent(
      m.library_visibility_private(),
    );
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    await waitFor(() => expect(trigger).toHaveFocus());
    const saved = (score: number) => expectRating(bookRatingText(score, getLocale()));
    await saved(8);
    const reopened = await openRating(context);
    await userEvent.click(reopened.editor.getByRole('button', { name: /^8\s*\/10$/ }));
    const field = reopened.editor.getByRole('textbox');
    await expect(field).toHaveFocus();
    await userEvent.keyboard('2.25{Enter}');
    const rounded = reopened.editor.getByRole('button', {
      name: new Intl.NumberFormat(getLocale()).format(2.5) + ' /10',
    });
    await expect(rounded).toHaveFocus();
    await userEvent.click(rounded);
    await userEvent.keyboard('1,8');
    await userEvent.tab();
    await waitFor(() => expect(reopened.editor.queryByRole('textbox')).toBeNull());
    await expect(reopened.editor.getByRole('combobox', { name: m.rating_visibility() })).toHaveFocus();
    await expect(reopened.editor.getByRole('slider')).toHaveAttribute('aria-valuenow', '4');
    await expect(trigger).toHaveTextContent(bookRatingText(8, getLocale()));
    await userEvent.click(reopened.editor.getByRole('button', { name: m.subject_rating_control_save() }));
    await waitFor(() => expect(reopened.trigger).toHaveFocus());
    await saved(2);
    const next = await openRating(context);
    await userEvent.click(next.editor.getByRole('button', { name: m.subject_rating_control_clear() }));
    await waitFor(() => expect(next.trigger).toHaveFocus());
    await expectRating(m.subject_book_rate_label());
  },
};

function narrationSource() {
  const settings = env as { WORK_RATING_SOURCES?: string };
  const previous = settings.WORK_RATING_SOURCES;
  settings.WORK_RATING_SOURCES = JSON.stringify({
    questions: { [narrationQuestion.realmId]: narrationQuestion.id },
  });
  return () => {
    if (previous === undefined) delete settings.WORK_RATING_SOURCES;
    else settings.WORK_RATING_SOURCES = previous;
  };
}

type RatingStoryContext = { canvasElement: HTMLElement };

async function openRatingPanel(context: RatingStoryContext) {
  await atView(context, 'reviews');
  const scope = within(context.canvasElement);
  const trigger = await scope.findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  const panel = await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
    name: m.work_rating_advanced(),
  });
  await waitFor(() => expect(panel).toBeVisible());
  return { picker: within(panel), panel, trigger };
}

async function openAdvanced(context: RatingStoryContext) {
  const { picker, panel, trigger } = await openRatingPanel(context);
  await picker.findByRole('button', { name: (name) => name.startsWith(narrationQuestion.label) });
  return { picker, panel, trigger };
}

async function browseCommunities(context: RatingStoryContext) {
  const controls = await openAdvanced(context);
  const { picker } = controls;
  await userEvent.click(picker.getByRole('tab', { name: m.work_rating_by_community() }));
  const first = await picker.findByRole('button', { name: (name) => name.startsWith(firstClub) });
  await expect(first).toHaveTextContent(firstIntroduction);
  await expect(first).not.toHaveTextContent('r/tide-archive');
  return { ...controls, first };
}

async function seekCommunity(context: RatingStoryContext) {
  const controls = await browseCommunities(context);
  const { picker } = controls;
  await userEvent.type(picker.getByRole('textbox', { name: m.work_rating_lookup() }), '10000{Enter}');
  const last = await picker.findByRole('button', { name: (name) => name.includes(lastClub) });
  return { ...controls, last };
}

async function seekQuestion(picker: ReturnType<typeof within>) {
  const input = await picker.findByRole('textbox', { name: m.work_rating_prefix() });
  await userEvent.type(input, 'Voice 10000{Enter}');
  return picker.findByRole('button', { name: (name) => name.includes(lastQuestion) });
}

export const AdvancedRatings: Story = {
  name: 'Advanced ratings · choose a question across communities',
  render: () => <BookStory view="reviews" state="rating-directory" />,
  play: async (context) => {
    const { picker } = await openAdvanced(context);
    await expect(picker.getByRole('tab', { name: m.work_rating_by_question() })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(picker.getAllByText(firstClub)[0]).toBeVisible();
    await expect(picker.getByText('Harbour Translators')).toBeVisible();
    await expect(picker.queryByRole('textbox', { name: m.work_rating_lookup() })).toBeNull();
  },
};

export const SimilarRatingQuestions: Story = {
  ...AdvancedRatings,
  name: 'Two Pacing questions from one community',
  play: async (context) => {
    const { picker } = await openAdvanced(context);
    await userEvent.type(picker.getByRole('textbox', { name: m.work_rating_prefix() }), 'Pacing{Enter}');
    await waitFor(() => expect(picker.queryByText(narrationQuestion.label)).toBeNull());
    const rows = await picker.findAllByRole('button', { name: /^Pacing / });
    await expect(rows).toHaveLength(2);
    await expect(rows[0]).toHaveTextContent('interludes');
    await expect(rows[1]).toHaveTextContent('between chapters');
  },
};

export const SparseRatingQuestions: Story = {
  name: 'More rating questions after an empty page',
  render: () => <BookStory view="reviews" state="rating-directory-sparse" />,
  play: async (context) => {
    const { picker } = await openRatingPanel(context);
    const result = await picker.findByRole('button', { name: (name) => name.startsWith(narrationQuestion.label) });
    await expect(result).toHaveTextContent(firstClub);
    await expect(picker.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
    await userEvent.click(picker.getByRole('button', { name: visitedPageName('next') }));
    await waitFor(() => expect(picker.queryByText(narrationQuestion.label)).toBeNull());
    await userEvent.click(await picker.findByRole('button', { name: visitedPageName('previous') }));
    await expect(
      await picker.findByRole('button', { name: (name) => name.startsWith(narrationQuestion.label) }),
    ).toHaveTextContent(firstClub);
  },
};

export const GuestRatingQuestion: Story = {
  name: 'A visitor reads a question before signing in',
  render: () => <BookStory member={false} view="reviews" state="rating-directory" />,
  play: async (context) => {
    const { picker } = await openAdvanced(context);
    await userEvent.click(picker.getByRole('button', { name: (name) => name.startsWith(narrationQuestion.label) }));
    const signIn = await picker.findByRole('link', { name: (name) => name.includes(narrationQuestion.label) });
    await expect(signIn).toHaveTextContent(m.work_rating_sign_in());
    const target = new URL(signIn.getAttribute('href')!, window.location.origin);
    await expect(target.searchParams.get('return_to')).toMatch(/\/reviews#advanced-ratings$/);
    await expect(picker.queryByRole('slider')).toBeNull();
    await expect(picker.queryByText(bookRatingText(8.5, getLocale(), true))).toBeNull();
  },
};

export const RatingCommunities: Story = {
  ...AdvancedRatings,
  name: 'Browse communities by name and introduction',
  play: async (context) => {
    await browseCommunities(context);
  },
};

export const CommunityDistribution: Story = {
  ...AdvancedRatings,
  name: 'Compare one community with Global and expand its distribution',
  play: async (context) => {
    const { first, picker } = await browseCommunities(context);
    await userEvent.click(first);
    const label = await picker.findByText(m.subject_ratings_distribution());
    await userEvent.click(label);
    await expect(label.closest('details')).toHaveAttribute('open');
    await picker.findByRole('button', { name: (name) => name.startsWith(narrationQuestion.label) });
  },
};

export const ManyRatingGroups: Story = {
  ...AdvancedRatings,
  name: 'Find the last of 10,000 reading groups',
  play: async (context) => {
    const { last } = await seekCommunity(context);
    await expect(last).toBeVisible();
  },
};

export const ManyRatingQuestions: Story = {
  ...AdvancedRatings,
  name: 'Find a question across 10,000 communities by title',
  play: async (context) => {
    const { picker } = await openAdvanced(context);
    const target = await seekQuestion(picker);
    await expect(target).toHaveTextContent(lastClub);
    await expect(target).toHaveTextContent('0–4');
  },
};

export const LateAnswer: Story = {
  ...AdvancedRatings,
  name: 'Interaction · answer the last question and return to both searches',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const { picker, last, trigger } = await seekCommunity(context);
    await userEvent.click(last);
    const target = await seekQuestion(picker);
    target.focus();
    await userEvent.keyboard('{Enter}');
    const slider = await picker.findByRole('slider');
    slider.focus();
    await userEvent.keyboard('{Home}');
    await expect(slider).toHaveAttribute('aria-valuetext', '0 / 4');
    await userEvent.click(picker.getByRole('button', { name: m.subject_rating_control_save() }));
    await picker.findByText(m.work_rating_saved({ score: '0 / 4' }), { exact: false });
    await userEvent.click(picker.getByRole('button', { name: m.work_rating_back_questions() }));
    await waitFor(() => expect(target).toHaveFocus());
    await expect(picker.getByRole('textbox', { name: m.work_rating_prefix() })).toHaveValue('Voice 10000');
    await userEvent.click(picker.getByRole('button', { name: m.work_rating_back_groups() }));
    await waitFor(() => expect(last).toHaveFocus());
    await expect(picker.getByRole('textbox', { name: m.work_rating_lookup() })).toHaveValue('10000');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
};

export const NarrationRating: Story = {
  name: 'One optional question on Overview',
  beforeEach: narrationSource,
  render: () => <BookStory state="narration" />,
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(narrationQuestion.label);
    await expect(context.canvasElement.querySelectorAll('[data-slot="work-rating-question"]')).toHaveLength(1);
    await expect(canvas.queryByRole('button', { name: m.work_rating_advanced() })).toBeNull();
    await coverActions(context).findByText(bookRatingText(8.5, getLocale()));
    await context.canvasElement.ownerDocument.fonts.ready;
    canvas.getByText(narrationQuestion.label).scrollIntoView({ block: 'center', behavior: 'instant' });
  },
};

export const SkipNarration: Story = {
  ...NarrationRating,
  name: 'Interaction · skip the invitation and keep the ordinary rating',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.work_rating_skip() }));
    await expect(canvas.queryByText(narrationQuestion.label)).toBeNull();
    await expect(coverActions(context).getByText(bookRatingText(8.5, getLocale()))).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-slot="work-ratings"]')).toBeVisible();
    const link = await canvas.findByRole('link', { name: m.work_rating_advanced() });
    await expect(link.getAttribute('href')).toMatch(/\/reviews#advanced-ratings$/);
    await userEvent.click(link);
    await atView(context, 'reviews');
    const panel = await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.work_rating_advanced(),
    });
    await waitFor(() => expect(panel).toBeVisible());
    await within(panel).findByRole('button', { name: (name) => name.startsWith(narrationQuestion.label) });
  },
};

async function openNarration(context: RatingStoryContext) {
  const { canvasElement } = context;
  const canvas = within(canvasElement);
  const body = canvasElement.ownerDocument.body;
  const answer = () => body.querySelector<HTMLButtonElement>('[data-slot="work-question-answer"] > button');
  const ready = answer();
  if (!ready && canvas.queryByRole('button', { name: m.work_rating_advanced() })) {
    const { picker } = await openAdvanced(context);
    const question = await picker.findByRole('button', { name: (name) => name.startsWith(narrationQuestion.label) });
    question.focus();
    await userEvent.keyboard('{Enter}');
  } else {
    const target =
      ready ?? (await canvas.findByRole('button', { name: (name) => name.includes(narrationQuestion.label) }));
    target.focus();
    await userEvent.keyboard('{Enter}');
  }
  const panel = body.querySelector<HTMLElement>('[data-slot="advanced-ratings"] [data-slot="work-rating-question"]');
  const editor = within(panel ?? (await within(body).findByRole('dialog', { name: narrationQuestion.label })));
  await editor.findByRole('slider');
  return { trigger: answer()!, editor };
}

async function chooseNarration(editor: Awaited<ReturnType<typeof openNarration>>['editor'], units: 0 | 3 | 4) {
  const slider = editor.getByRole('slider');
  slider.focus();
  await userEvent.keyboard(units === 0 ? '{Home}' : units === 4 ? '{End}' : '{End}{ArrowLeft}');
  await expect(slider).toHaveAttribute('aria-valuenow', String(units));
}

export const AnswerNarration: Story = {
  name: 'Rate how distinct the two narrators sound',
  render: () => <BookStory view="reviews" state="narration" />,
  play: async (context) => {
    await atView(context, 'reviews');
    await within(context.canvasElement).findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
    const { editor } = await openNarration(context);
    await expect(editor.getByRole('slider')).toHaveAttribute('aria-valuetext', m.subject_rating_control_unrated());
  },
};

export const SavedNarration: Story = {
  ...AnswerNarration,
  name: 'Compare a private narration answer with the overall rating',
  play: async (context) => {
    await atView(context, 'reviews');
    await within(context.canvasElement).findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
    const { trigger, editor } = await openNarration(context);
    await chooseNarration(editor, 3);
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    const section = trigger.closest<HTMLElement>('[data-slot="advanced-ratings"]')!;
    await waitFor(() => expect(trigger).toHaveTextContent(m.work_rating_edit()));
    await within(section).findByText(bookRatingText(8.5, getLocale(), true), {
      selector: '[data-slot=work-rating-question] p',
    });
    await context.canvasElement.ownerDocument.fonts.ready;
  },
};

export const NarrationAnswer: Story = {
  name: 'Interaction · save, edit and clear a storytelling answer without replacing the work rating',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory view="reviews" state="narration" />,
  play: async (context) => {
    await atView(context, 'reviews');
    await within(context.canvasElement).findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
    const saved = bookRatingText(8.5, getLocale(), true);
    const { trigger, editor } = await openNarration(context);
    const question = trigger.closest<HTMLElement>('[data-slot="work-rating-question"]')!;
    const row = within(question);
    await expect(editor.getByRole('slider')).toHaveAttribute('aria-valuetext', m.subject_rating_control_unrated());
    const save = async (dialog: typeof editor, score: number) => {
      await userEvent.click(dialog.getByRole('button', { name: m.subject_rating_control_save() }));
      await waitFor(() => expect(trigger).toHaveFocus());
      await expect(trigger).toHaveTextContent(m.work_rating_edit());
      await expect(row.getByRole('status')).toHaveTextContent(`${score} / 4`);
      await expect(row.getByRole('status')).toHaveTextContent(m.library_visibility_private());
      await expect(question).toHaveTextContent(m.work_rating_group_pending());
      await expect(row.getByText(saved)).toBeVisible();
    };
    await chooseNarration(editor, 3);
    await save(editor, 3);
    const cancelled = await openNarration(context);
    await chooseNarration(cancelled.editor, 0);
    await expect(cancelled.editor.getByText(/3 \/ 4/)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(row.getByRole('status')).toHaveTextContent('3 / 4');
    const edit = await openNarration(context);
    await expect(edit.editor.getByRole('slider')).toHaveAttribute('aria-valuenow', '3');
    await chooseNarration(edit.editor, 0);
    await save(edit.editor, 0);
    const clear = await openNarration(context);
    await userEvent.click(clear.editor.getByRole('button', { name: m.subject_rating_control_clear() }));
    await expect(clear.editor.getByText(/0 \/ 4/)).toBeVisible();
    await userEvent.click(clear.editor.getByRole('button', { name: m.library_my_ratings_confirm_clear() }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(trigger).toHaveTextContent(m.work_rating_answer());
    await expect(row.getByText(saved)).toBeVisible();
    const fresh = await openNarration(context);
    await expect(fresh.editor.getByRole('slider')).toHaveAttribute(
      'aria-valuetext',
      m.subject_rating_control_unrated(),
    );
  },
};

export const StaleNarrationAnswer: Story = {
  name: 'Interaction · compare another tab’s public zero before saving a new private answer',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory view="reviews" state="narration" />,
  play: async (context) => {
    await atView(context, 'reviews');
    await within(context.canvasElement).findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
    const { trigger, editor } = await openNarration(context);
    await chooseNarration(editor, 4);
    const other = changeBookRatingElsewhere(narrationQuestion.id, 0);
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    await expect(await editor.findByRole('button', { name: m.rating_conflict_keep() })).toHaveFocus();
    await expect(editor.getByText(/0 \/ 4/)).toBeVisible();
    await expect(other.writes.map((write) => write.revision)).toEqual([null]);
    await expect(other.current()).toMatchObject({ revision: 1, units: 0, audience: 'public' });
    await userEvent.click(editor.getByRole('button', { name: (name) => name.includes('4 / 4') }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(other.writes.map((write) => write.revision)).toEqual([null, 1]);
    await expect(other.writes[1]!.key).toBeTruthy();
    await expect(other.writes[1]!.key).not.toBe(other.writes[0]!.key);
    await expect(other.current()).toMatchObject({ revision: 2, units: 4, audience: 'private' });
    await expect(trigger).toHaveAccessibleDescription(/4 \/ 4/);
    await expect(editor.getByText(bookRatingText(8.5, getLocale(), true))).toBeVisible();
    const reopened = await openNarration(context);
    await expect(reopened.editor.getByRole('slider')).toHaveAttribute('aria-valuenow', '4');
  },
};

export const StaleNarrationClear: Story = {
  name: 'Interaction · a newer community zero requires a fresh decision to clear',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory view="reviews" state="narration" />,
  play: async (context) => {
    await atView(context, 'reviews');
    await within(context.canvasElement).findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
    changeBookRatingElsewhere(narrationQuestion.id, 3);
    const { editor, trigger } = await openNarration(context);
    const clear = () => userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_clear() }));
    const confirm = () => userEvent.click(editor.getByRole('button', { name: m.library_my_ratings_confirm_clear() }));
    await clear();
    await expect(editor.getByText(/3 \/ 4/)).toBeVisible();
    const other = changeBookRatingElsewhere(narrationQuestion.id, 0);
    await confirm();
    await expect(await editor.findByText(/0 \/ 4/)).toBeVisible();
    await expect(other.writes.map((command) => command.revision)).toEqual([1]);
    await expect(editor.getByRole('button', { name: m.rating_conflict_keep() })).toHaveFocus();
    await expect(editor.getByText(m.library_my_ratings_confirm_clear_title())).toBeVisible();
    await expect(other.current()).toMatchObject({ units: 0, audience: 'public', revision: 2 });
    await confirm();
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(other.writes.map((command) => command.revision)).toEqual([1, 2]);
    await expect(other.writes[1]!.key).not.toBe(other.writes[0]!.key);
    await expect(other.current()).toBeUndefined();
    await expect(trigger).toHaveTextContent(m.work_rating_answer());
    await expect(editor.getByText(bookRatingText(8.5, getLocale(), true))).toBeVisible();
  },
};

export const KeepNewerRating: Story = {
  name: 'Interaction · a stale clear keeps the newer overall rating',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { trigger, editor } = await openRating(context);
    const other = changeBookRatingElsewhere(QUESTION, 0);
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_clear() }));
    await userEvent.click(await editor.findByRole('button', { name: m.rating_conflict_keep() }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(trigger).toHaveTextContent(bookRatingText(0, getLocale()));
    await expect(other.writes.map((write) => write.revision)).toEqual([1]);
    await expect(other.current()).toMatchObject({ units: 0, revision: 2, audience: 'public' });
  },
};

export const ReassignedNarration: Story = {
  name: 'Interaction · a replaced community question needs a fresh choice',
  tags: ['!dev', 'interaction'],
  beforeEach: narrationSource,
  render: () => <BookStory state="narration" />,
  play: async (context) => {
    await bookReady(context);
    const { editor } = await openNarration(context);
    await chooseNarration(editor, 3);
    (env as { WORK_RATING_SOURCES?: string }).WORK_RATING_SOURCES = '{}';
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    await expect(await editor.findByText(m.rating_conflict_changed())).toBeVisible();
    await expect(editor.queryByText(/3 \/ 4/)).toBeNull();
    await expect(editor.queryByRole('button', { name: m.subject_rating_control_save() })).toBeNull();
    await userEvent.click(editor.getByRole('button', { name: m.rating_conflict_review() }));
    await waitFor(() => expect(context.canvasElement.querySelector('[data-slot="work-question-answer"]')).toBeNull());
    await expect(context.canvasElement.querySelector('[data-slot="work-rating-question"]')).toBeNull();
    await expect(coverActions(context).getByText(bookRatingText(8.5, getLocale()))).toBeVisible();
  },
};

export const ChangedScaleAfterInterruption: Story = {
  name: 'Interaction · a new scale cannot settle a lost acknowledgement',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory view="reviews" state="narration-uncertain" />,
  play: async (context) => {
    await atView(context, 'reviews');
    await within(context.canvasElement).findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
    const { editor } = await openNarration(context);
    await chooseNarration(editor, 4);
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    const retry = await editor.findByRole('button', { name: m.subject_rating_control_retry_save() });
    await waitFor(() => expect(retry).toBeEnabled());
    replaceNarrationScale();
    await userEvent.click(retry);
    await waitFor(() => expect(retry).toBeEnabled());
    await expect(await editor.findByText(m.subject_rating_control_read_failed())).toBeVisible();
    await expect(editor.getByText(/4 \/ 4/)).toBeVisible();
    await expect(editor.queryByText(m.rating_conflict_notice())).toBeNull();
    await expect(editor.queryByRole('button', { name: m.subject_rating_control_save() })).toBeNull();
    await expect(retry).toBeEnabled();
  },
};

export const InterruptedNarrationRating: Story = {
  name: 'A storytelling rating with a lost acknowledgement',
  render: () => <BookStory view="reviews" state="narration-uncertain" />,
  play: async (context) => {
    await atView(context, 'reviews');
    await within(context.canvasElement).findByRole('button', { name: m.work_rating_advanced() }, { timeout: 10000 });
    const { editor } = await openNarration(context);
    await chooseNarration(editor, 0);
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    await expect(await editor.findByText(m.subject_rating_control_read_separate())).toBeVisible();
    await expect(editor.getByRole('button', { name: m.subject_rating_control_retry_save() })).toBeEnabled();
  },
};

export const PublicRatingRetry: Story = {
  name: 'Interaction · recover the public score alongside a saved rating',
  render: () => <BookStory state="rating-retry" />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const saved = await coverActions(context).findByText(bookRatingText(8.5, getLocale()));
    const status = await canvas.findByRole('group', { name: m.rating_population_source_figure() });
    const retry = within(status).getByRole('button', { name: m.subject_section_retry() });
    await expect(context.canvasElement.querySelector('[data-slot="work-rating-headline"]')).toBeNull();
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(status.querySelector('[data-slot="work-ratings"]')).toBeVisible();
      expect(context.canvasElement.querySelector('[data-slot="work-rating-headline"]')).toHaveAttribute(
        'href',
        expect.stringContaining('/reviews'),
      );
      expect(status).toHaveFocus();
    });
    await expect(saved).toBeVisible();
    await expect(saved).toHaveTextContent(bookRatingText(8.5, getLocale()));
  },
};

export const CommunityReviewDisclosure: Story = {
  name: 'Interaction · read the rest of a community review',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const community = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    const [first, second] = Array.from(community.querySelectorAll<HTMLElement>('[data-slot="subject-review"]'));
    const row = within(first!);
    const detail = first!.querySelector<HTMLDetailsElement>('[data-slot="content-preview-disclosure"] > details')!;
    const summary = detail.querySelector('summary')!;
    const full = within(detail.querySelector<HTMLElement>('div')!);
    const tail = full.getByText(/I came back the evening after I finished/);
    await expect(tail).not.toBeVisible();
    await userEvent.click(row.getByText(m.home_card_expand(), { exact: true }));
    await expect(detail).toHaveAttribute('open');
    await expect(tail).toBeVisible();
    await expect(second!.querySelector('details[open]')).toBeNull();
    await userEvent.click(await row.findByText(m.disclosure_show_less(), { exact: true }));
    await expect(summary).toHaveFocus();
    await expect(detail).not.toHaveAttribute('open');
    await expect(tail).not.toBeVisible();
    const name = `${m.library_follow()}: @${atlasShowcaseReviewer.handle}`;
    const trigger = await row.findByRole('button', { name });
    await userEvent.click(trigger);
    const body = within(context.canvasElement.ownerDocument.body);
    const author = within(await body.findByRole('dialog', { name }));
    const follow = m.library_follow_privately();
    await userEvent.click(await author.findByRole('button', { name: follow }));
    await body.findByRole('dialog', { name: `${m.library_follow_manage()}: @${atlasShowcaseReviewer.handle}` });
    await userEvent.click(await author.findByRole('button', { name: m.library_follow_unfollow() }));
    await expect(await author.findByRole('button', { name: follow })).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const CommunityReviewSearch: Story = {
  name: 'Interaction · search published reviews',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    await atView(context, 'overview');
    await userEvent.click(context.canvasElement.querySelector<HTMLElement>('[data-slot="work-rating-headline"]')!);
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    const title = bookReviewTitles[10]!;
    const reviewRegion = () => context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    const search = (value: string) =>
      userEvent.type(canvas.getByRole('searchbox', { name: m.subject_book_review_search() }), value + '{Enter}');
    await search('READING ALOUD');
    await atView(context, 'reviews');
    await expect(await canvas.findByRole('link', { name: title })).toBeVisible();
    await expect(reviewRegion().querySelectorAll('article')).toHaveLength(1);
    await expect(canvas.getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue('reading aloud');
    await userEvent.click(canvas.getByRole('button', { name: m.subject_book_review_search_clear() }));
    await expect(await canvas.findByRole('heading', { name: bookReviewTitles[0]! })).toBeVisible();
    await userEvent.click(within(reviewRegion()).getByRole('link', { name: visitedPageName(2) }));
    await waitFor(() =>
      expect(within(reviewRegion()).queryByRole('heading', { name: bookReviewTitles[0]! })).toBeNull(),
    );
    await search('whose cloth went around a parcel');
    await expect(await canvas.findByRole('link', { name: bookReviewTitles[5]! })).toBeVisible();
    await expect(reviewRegion().querySelectorAll('article')).toHaveLength(1);
  },
};

export const CommunityReviewFilter: Story = {
  name: 'Interaction · filter by a published rating criterion',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory view="reviews" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { name: m.subject_review_editorial() }, { timeout: 10_000 });
    const controls = () =>
      within(context.canvasElement.querySelector<HTMLElement>('[data-slot="book-review-controls"]')!);
    const region = context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    await waitFor(() => expect(region.querySelectorAll('[data-star-band]')).toHaveLength(10));
    const filters = await reviewFilters(context.canvasElement);
    await expect(filters.queryAllByRole('link').some((link) => link.getAttribute('href')?.includes('stars='))).toBe(
      false,
    );
    const pacing = reviewQuestions[1];
    const criterion = await filters.findByRole('link', { name: pacing.label });
    await expect(criterion).toHaveAttribute('href', expect.stringContaining(`ratingQuestionId=${pacing.id}`));
    await userEvent.click(criterion);
    await atView(context, 'reviews');
    const reading = await canvas.findByRole('link', { name: bookReviewTitles[10]! });
    const score = reading.closest('article')!.querySelector('[data-slot="review-score"]')!;
    await waitFor(() => expect(score).toHaveTextContent(pacing.label));
    await expect(score).toHaveTextContent(recordedUnits(18, getLocale()));
    await expect(score).toHaveTextContent(m.review_rating_scale_unknown());
    await expect(score).not.toHaveTextContent('/');
    const input = await within(context.canvasElement).findByRole('searchbox', { name: m.subject_book_review_search() });
    await userEvent.type(input, 'ending room{Enter}');
    await expect(await canvas.findByText(m.search_no_results())).toBeVisible();
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-review-criterion]')).toHaveTextContent(pacing.label),
    );
    await userEvent.click(
      controls().getByRole('link', { name: (label) => label.startsWith(m.subject_book_review_any_criterion()) }),
    );
    const spoiler = await canvas.findByRole('link', { name: bookReviewTitles[7]! });
    await expect(
      within(spoiler.closest('article')!).getByRole('button', { name: m.subject_spoiler_show() }),
    ).toBeVisible();
    await expect(canvas.getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue('ending room');
  },
};

export const SameNameReviewFilter: Story = {
  name: 'Interaction · distinguish a matching citation from an overall rating range',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory view="reviews" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    const style = reviewQuestions[4];
    const title = bookReviewTitles[9]!;
    const rowScore = () =>
      canvas.getByRole('link', { name: title }).closest('article')!.querySelector('[data-slot="review-score"]');
    const overall = new Intl.NumberFormat(getLocale()).format(5.5) + ' / 10';
    const { controls, criterion } = await openReviewQuestions(context.canvasElement);
    await expect(criterion).toHaveTextContent(style.label);
    await expect(criterion).toHaveTextContent(m.rating_native_scale({ min: '1', max: '5', step: '1' }));
    const standard = controls.getByRole('link', { name: (label) => label.includes(m.review_rating_overall()) });
    await expect(standard).toHaveTextContent(style.label);
    await expect(standard).toHaveTextContent(
      m.rating_native_scale({ min: '0', max: '10', step: new Intl.NumberFormat(getLocale()).format(0.5) }),
    );
    criterion.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(rowScore()).toHaveTextContent(recordedUnits(4, getLocale())));
    await waitFor(() => expect(rowScore()).toHaveTextContent(style.meaning));
    await expect(rowScore()).not.toHaveTextContent('/');
    await expect(await canvas.findByText(m.review_rating_replace_question())).toBeVisible();
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-review-criterion]')).toHaveTextContent(style.meaning),
    );
    const search = await canvas.findByRole('searchbox', { name: m.subject_book_review_search() });
    await userEvent.type(search, 'station keeper{Enter}');
    const band = await waitFor(() => {
      const link = context.canvasElement.querySelector<HTMLAnchorElement>('[data-star-band="6"]')!;
      expect(new URL(link.href).searchParams.get('q')).toBe('station keeper');
      return link;
    });
    const params = new URL(band.href).searchParams;
    await expect(params.has('ratingQuestionId')).toBe(false);
    await userEvent.click(band);
    await waitFor(() => expect(rowScore()).toHaveTextContent(overall));
    await expect(context.canvasElement.querySelector('[data-review-criterion]')).toBeNull();
    await expect(context.canvasElement.querySelector('[data-slot="book-review-active-stars"]')).toHaveAttribute(
      'data-stars',
      '6',
    );
    await expect(canvas.getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue('station keeper');
  },
};

export const SignedOutNavigationInteraction: Story = {
  name: 'Interaction · signed-out reviews and return',
  render: () => <BookStory member={false} />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await bookReady(context);
    await expect(within(context.canvasElement).queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
    await visit(context, 'reviews');
    const title = 'A city worth getting lost in';
    const search = () => within(context.canvasElement).getByRole('searchbox', { name: m.subject_book_review_search() });
    const review = () =>
      within(context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!).findByRole('link', {
        name: title,
      });
    await userEvent.type(search(), title.toUpperCase() + '{Enter}');
    await waitFor(() => expect(search()).toHaveValue(title.toLowerCase()));
    (await review()).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await within(context.canvasElement).findByRole('heading', { name: title, level: 1 })).toBeVisible();
    await historyTo(context, 'back', 'reviews');
    await expect(search()).toHaveValue(title.toLowerCase());
    await expect(await review()).toHaveFocus();
    await waitFor(async () => {
      const bounds = (await review()).getBoundingClientRect();
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
    });
    await visit(context, 'overview');
  },
};

export const SummaryReturnInteraction: Story = {
  name: 'Interaction · return to the summary after checking a citation',
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const readSummary = async () => {
      const heading = await canvas.findByRole('heading', { name: m.subject_review_editorial() }, { timeout: 10_000 });
      return within(heading.closest('article')!);
    };
    const summary = await readSummary();
    const details = summary.getByRole('button', { name: m.conversation_post_details() });
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    await expect(summary.queryByRole('link', { name: m.subject_review_summary_post() })).toBeNull();
    await userEvent.click(details);
    const panel = within(
      await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
        name: m.conversation_post_details(),
      }),
    );
    await expect(panel.getByRole('link', { name: m.subject_review_summary_post() })).toHaveAttribute(
      'href',
      `/${getLocale()}/posts/${atlasEditorial.postId}/revisions/${bookId(2153)}`,
    );
    const references = await panel.findByRole('button', { name: m.post_references_title() });
    await userEvent.click(references);
    const dialog = await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.post_references_title(),
    });
    await userEvent.click(within(dialog).getByRole('button', { name: /Gwen Field/ }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(references).toHaveFocus(), { timeout: 3000 });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(details).toHaveFocus());
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    // The named link opens the recorded review, independently of the current feed row.
    await userEvent.click(summary.getByRole('link', { name: 'Gwen Field' }));
    await expect(await canvas.findByRole('heading', { name: m.exact_revision_heading(), level: 1 })).toBeVisible();
    await historyTo(context, 'back', 'overview');
    await readSummary();
    await waitFor(() =>
      expect(canvas.getByRole('heading', { name: m.subject_book_community_reviews() })).toHaveFocus(),
    );
  },
};

export const ReviewReturnInteraction: Story = {
  name: 'Interaction · review continuation, reader and return',
  render: () => <BookStory view="reviews" />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: visitedPageName(2) }));
    const review = await canvas.findByRole('link', { name: 'Every borrowed day has a cost' });
    await userEvent.click(review);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Every borrowed day has a cost' })).toBeVisible();
    await historyTo(context, 'back', 'reviews');
    await waitFor(() => expect(canvas.getByRole('link', { name: 'Every borrowed day has a cost' })).toHaveFocus());
    await visit(context, 'overview');
    await bookReady(context);
    const band = () => context.canvasElement.querySelector<HTMLAnchorElement>('[data-star-band="10"]');
    await waitFor(() => expect(band()).toBeVisible());
    band()!.focus();
    await userEvent.keyboard('{Enter}');
    await atView(context, 'reviews');
    await waitFor(() => expect(band()).toHaveAttribute('aria-current', 'true'));
    await historyTo(context, 'back', 'overview');
    await bookReady(context);
    await waitFor(() => expect(band()).toHaveFocus());
  },
};

export const PermissionLimitedInteraction: Story = {
  name: 'Interaction · denied rating and saved readback',
  render: () => <BookStory state="limited" />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const { editor } = await openRating(context);
    editor.getByRole('slider').focus();
    await userEvent.keyboard('{ArrowLeft}');
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    await expect(await editor.findByText(m.subject_rating_control_error())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('heading', { level: 1 })).toBeVisible());
    await visit(context, 'editions');
    await visit(context, 'overview');
    await expect(await coverActions(context).findByText(bookRatingText(8.5, getLocale()))).toBeVisible();
  },
};
export const MemberReadbackInteraction: Story = {
  name: 'Interaction · library and rating writes read back',
  render: () => <BookStory />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await bookReady(context);
    const saved = bookRatingText(8.5, getLocale());
    await expect(await coverActions(context).findByText(saved)).toBeVisible();
    await expect(within(context.canvasElement).getAllByText(saved)).toHaveLength(1);
    const state = await bookShelfState(context);
    await expectSelectValue(state, recordedBookState(1)!);
    await chooseSelectValue(state, recordedBookState(2)!);
    await waitFor(() =>
      expectSelectValue(
        within(context.canvasElement).getByRole('combobox', { name: m.library_subject_entry() }),
        recordedBookState(2)!,
      ),
    );
    const draft = await openRating(context);
    await chooseSelectValue(draft.editor.getByRole('combobox', { name: m.rating_visibility() }), 'public');
    await expect(draft.editor.getByRole('button', { name: m.subject_rating_control_save_public() })).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(draft.trigger).toHaveFocus());
    const { editor } = await openRating(context);
    await expect(editor.getByRole('slider')).toHaveAttribute('aria-valuenow', '17');
    await expect(editor.getByRole('combobox', { name: m.rating_visibility() })).toHaveTextContent(
      m.library_visibility_private(),
    );
    editor.getByRole('slider').focus();
    await userEvent.keyboard('{ArrowLeft}');
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    await expect(await coverActions(context).findByText(bookRatingText(8, getLocale()))).toBeVisible();
    await visit(context, 'editions');
    await visit(context, 'overview');
    await expect(await coverActions(context).findByText(bookRatingText(8, getLocale()))).toBeVisible();
    await expectSelectValue(await bookShelfState(context), recordedBookState(2)!);
  },
};
